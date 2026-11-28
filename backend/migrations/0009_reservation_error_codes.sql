-- Stable SQLSTATEs let both the HTTP and gRPC adapters map domain failures
-- without depending on database error text or locale.
CREATE OR REPLACE FUNCTION reserve_credits(
    p_id uuid,
    p_user uuid,
    p_key text,
    p_model text,
    p_seconds integer,
    p_fast boolean
)
RETURNS TABLE(
    id uuid,
    user_id uuid,
    model text,
    reserved bigint,
    consumed bigint,
    status text,
    duration_seconds integer
)
LANGUAGE plpgsql AS $$
DECLARE
    existing reservations%ROWTYPE;
    price pricing%ROWTYPE;
    wallet_available bigint;
    amount bigint;
BEGIN
    IF length(p_key) NOT BETWEEN 1 AND 128 OR p_seconds NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION USING ERRCODE = 'PZ001', MESSAGE = 'invalid reservation';
    END IF;

    SELECT w.available INTO wallet_available
    FROM wallets w
    WHERE w.user_id = p_user
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'PZ002', MESSAGE = 'account not found';
    END IF;

    SELECT r.* INTO existing
    FROM reservations r
    WHERE r.user_id = p_user AND r.idempotency_key = p_key;
    IF FOUND THEN
        IF existing.model <> p_model
            OR existing.duration_seconds <> p_seconds
            OR existing.fast <> p_fast
        THEN
            RAISE EXCEPTION USING ERRCODE = 'PZ003', MESSAGE = 'idempotency key conflicts with another request';
        END IF;
        RETURN QUERY SELECT existing.id, existing.user_id, existing.model, existing.reserved,
            existing.consumed, existing.status, existing.duration_seconds;
        RETURN;
    END IF;

    SELECT p.* INTO price FROM pricing p WHERE p.model = p_model;
    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'PZ004', MESSAGE = 'unknown model';
    END IF;

    amount := price.standard_credits_per_second * p_seconds
        * (CASE WHEN p_fast THEN price.fast_multiplier ELSE 1 END);
    IF wallet_available < amount THEN
        RAISE EXCEPTION USING ERRCODE = 'PZ005', MESSAGE = 'insufficient credits';
    END IF;

    UPDATE wallets w
    SET available = w.available - amount,
        reserved = w.reserved + amount,
        version = w.version + 1
    WHERE w.user_id = p_user;
    INSERT INTO reservations(id, user_id, idempotency_key, model, duration_seconds, fast, reserved)
    VALUES (p_id, p_user, p_key, p_model, p_seconds, p_fast, amount);
    INSERT INTO ledger_entries(user_id, reservation_id, event, available_delta, reserved_delta)
    VALUES (p_user, p_id, 'reserve', -amount, amount);
    PERFORM pg_notify('wallet_changed', p_user::text);

    RETURN QUERY SELECT p_id, p_user, p_model, amount, 0::bigint, 'reserved'::text, p_seconds;
END;
$$;
