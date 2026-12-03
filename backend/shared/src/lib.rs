use serde::{Deserialize, Serialize};
use uuid::Uuid;
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct Balance {
    pub available: i64,
    pub reserved: i64,
    pub version: i64,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Reservation {
    pub id: Uuid,
    pub user_id: Uuid,
    pub model: String,
    pub reserved: i64,
    pub consumed: i64,
    pub status: String,
    pub duration_seconds: i32,
}
#[derive(Deserialize)]
pub struct ReserveRequest {
    pub model: String,
    pub seconds: i32,
    pub fast: bool,
}
