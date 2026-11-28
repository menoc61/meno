// Tonic's generated service traits require `tonic::Status`; keep its mandated
// large error type at this RPC boundary instead of boxing it across the API.
#![allow(clippy::result_large_err)]

use crate::{auth, ledger, server::AppState};
use std::pin::Pin;
use tokio_stream::Stream;
use tonic::{Request, Response, Status};
pub mod proto {
    tonic::include_proto!("meno.v1");
}
#[derive(Clone)]
pub struct Studio(pub AppState);
impl Studio {
    async fn user<T>(&self, request: &Request<T>) -> Result<(uuid::Uuid, usize), Status> {
        let bearer = request
            .metadata()
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.strip_prefix("Bearer "))
            .ok_or(Status::unauthenticated("authentication required"))?;
        let user = auth::verify(bearer, &self.0.jwt_key)
            .map_err(|_| Status::unauthenticated("invalid token"))?;
        let account = sqlx::query!("SELECT suspended FROM users WHERE id=$1", user)
            .fetch_optional(&self.0.pool)
            .await
            .map_err(|_| Status::unavailable("account unavailable"))?
            .ok_or(Status::unauthenticated("account not found"))?;
        if account.suspended {
            return Err(Status::permission_denied("account suspended"));
        }
        if !auth::rate_limit(&self.0.redis, &user.to_string(), 120)
            .await
            .map_err(|_| Status::unavailable("rate limiter unavailable"))?
        {
            return Err(Status::resource_exhausted("rate limit"));
        }
        let mut validation = jsonwebtoken::Validation::new(jsonwebtoken::Algorithm::HS256);
        validation.set_audience(&["meno-desktop"]);
        validation.set_issuer(&["menocorp"]);
        let expiry = jsonwebtoken::decode::<auth::Claims>(
            bearer,
            &jsonwebtoken::DecodingKey::from_secret(self.0.jwt_key.as_bytes()),
            &validation,
        )
        .map_err(|_| Status::unauthenticated("invalid token"))?
        .claims
        .exp;
        Ok((user, expiry))
    }
}
fn map_balance(b: meno_shared::Balance) -> proto::Balance {
    proto::Balance {
        available: b.available,
        reserved: b.reserved,
        version: b.version,
    }
}

fn reserve_error_status(error: ledger::ReserveError) -> Status {
    use ledger::ReserveError as Reserve;

    match error {
        Reserve::InsufficientCredits => Status::resource_exhausted("insufficient credits"),
        Reserve::IdempotencyConflict => Status::already_exists("idempotency conflict"),
        Reserve::AccountNotFound => Status::not_found("account not found"),
        Reserve::InvalidIdempotencyKey
        | Reserve::InvalidDuration
        | Reserve::InvalidReservation
        | Reserve::UnknownModel => Status::invalid_argument("invalid reservation"),
        Reserve::Database(_) => Status::internal("reservation unavailable"),
    }
}

#[tonic::async_trait]
impl proto::studio_server::Studio for Studio {
    async fn get_balance(
        &self,
        request: Request<proto::Empty>,
    ) -> Result<Response<proto::Balance>, Status> {
        let (user, _) = self.user(&request).await?;
        Ok(Response::new(map_balance(
            ledger::balance(&self.0.pool, user)
                .await
                .map_err(|_| Status::internal("balance unavailable"))?,
        )))
    }
    type WatchBalanceStream = Pin<Box<dyn Stream<Item = Result<proto::Balance, Status>> + Send>>;
    async fn watch_balance(
        &self,
        request: Request<proto::Empty>,
    ) -> Result<Response<Self::WatchBalanceStream>, Status> {
        let (user, expiry) = self.user(&request).await?;
        let permit = self
            .0
            .streams
            .clone()
            .try_acquire_owned()
            .map_err(|_| Status::resource_exhausted("stream capacity"))?;
        let state = self.0.clone();
        let mut updates = state.updates.subscribe();
        let stream = async_stream::try_stream! {
        let _permit=permit;let mut version=-1;
        let timeout=tokio::time::sleep(std::time::Duration::from_secs(expiry.saturating_sub(auth::now()) as u64));tokio::pin!(timeout);
        loop{
         let balance=ledger::balance(&state.pool,user).await.map_err(|_|Status::internal("balance unavailable"))?;
         if balance.version!=version{version=balance.version;yield map_balance(balance);}
         loop{
          let event=tokio::select!{_=&mut timeout=>Err(Status::unauthenticated("token expired")),notification=updates.recv()=>Ok(notification)};
          match event?{Ok(id)if id==user=>break,Err(tokio::sync::broadcast::error::RecvError::Lagged(_))=>break,Err(_)=>{Err(Status::unavailable("stream closed"))?;},_=>{}}
         }
        }
        };
        Ok(Response::new(Box::pin(stream)))
    }
    async fn reserve(
        &self,
        request: Request<proto::ReserveRequest>,
    ) -> Result<Response<proto::Reservation>, Status> {
        let (user, _) = self.user(&request).await?;
        let r = request.into_inner();
        let reservation = ledger::reserve(
            &self.0.pool,
            user,
            &r.idempotency_key,
            &meno_shared::ReserveRequest {
                model: r.model,
                seconds: r.seconds,
                fast: r.fast,
            },
        )
        .await
        .map_err(reserve_error_status)?;
        Ok(Response::new(proto::Reservation {
            id: reservation.id.to_string(),
            reserved: reservation.reserved,
            status: reservation.status,
        }))
    }
}

#[cfg(test)]
mod reservation_error_tests {
    use super::reserve_error_status;
    use crate::ledger::ReserveError;
    use tonic::Code;

    #[test]
    fn maps_reservation_errors_to_specific_grpc_statuses() {
        assert_eq!(
            reserve_error_status(ReserveError::InsufficientCredits).code(),
            Code::ResourceExhausted
        );
        assert_eq!(
            reserve_error_status(ReserveError::IdempotencyConflict).code(),
            Code::AlreadyExists
        );
        assert_eq!(
            reserve_error_status(ReserveError::AccountNotFound).code(),
            Code::NotFound
        );
        assert_eq!(
            reserve_error_status(ReserveError::UnknownModel).code(),
            Code::InvalidArgument
        );
        assert_eq!(
            reserve_error_status(ReserveError::Database(sqlx::Error::RowNotFound)).code(),
            Code::Internal
        );
    }
}
