FROM rust:1-slim-trixie AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY .sqlx ./.sqlx
COPY crates ./crates
COPY shared ./shared
COPY backend ./backend
ENV SQLX_OFFLINE=true CARGO_PROFILE_RELEASE_DEBUG=0
RUN cargo build --release --locked -p meno-backend --bin meno-backend
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/* && useradd --create-home --uid 10001 meno
COPY --from=build /src/target/release/meno-backend /usr/local/bin/meno-api
USER meno
EXPOSE 4318
ENTRYPOINT ["meno-api"]
