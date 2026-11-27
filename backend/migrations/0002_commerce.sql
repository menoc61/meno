ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin'));
ALTER TABLE users ADD COLUMN suspended boolean NOT NULL DEFAULT false;
CREATE TABLE credit_packs(id text PRIMARY KEY,name text NOT NULL,amount_cents bigint NOT NULL CHECK(amount_cents>0),credits bigint NOT NULL CHECK(credits>0),active boolean NOT NULL DEFAULT true);
INSERT INTO credit_packs VALUES('starter','Starter',1500,500,true),('creator','Creator',3900,1500,true),('studio','Studio',9900,4000,true);
ALTER TABLE purchases ADD COLUMN pack_id text REFERENCES credit_packs(id);
CREATE TABLE entitlements(user_id uuid PRIMARY KEY REFERENCES users(id),active boolean NOT NULL DEFAULT true,seats integer NOT NULL DEFAULT 2 CHECK(seats BETWEEN 1 AND 100),version bigint NOT NULL DEFAULT 1);
CREATE TABLE activations(user_id uuid NOT NULL REFERENCES entitlements(user_id),device_id uuid NOT NULL,device_name text NOT NULL,activated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,device_id));
CREATE TABLE admin_audit(id bigserial PRIMARY KEY,actor uuid NOT NULL REFERENCES users(id),target uuid REFERENCES users(id),action text NOT NULL,reason text NOT NULL,idempotency_key text NOT NULL,request_hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(actor,idempotency_key));
CREATE TABLE provider_secrets(name text PRIMARY KEY,ciphertext bytea NOT NULL,nonce bytea NOT NULL,updated_by uuid NOT NULL REFERENCES users(id),updated_at timestamptz NOT NULL DEFAULT now());
