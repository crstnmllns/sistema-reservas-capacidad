-- Store only a SHA-256 digest; the reservation access token is never persisted in plaintext.
ALTER TABLE reservations
  ADD COLUMN access_token_hash char(64);
