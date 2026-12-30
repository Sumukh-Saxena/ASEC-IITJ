ALTER TABLE discord_oauth_state ADD COLUMN web_session_id INTEGER
    REFERENCES auth_session (id) ON DELETE CASCADE;

ALTER TABLE push_endpoint ADD COLUMN web_session_id INTEGER
    REFERENCES auth_session (id) ON DELETE CASCADE;

CREATE UNIQUE INDEX ix_push_endpoint_web_session ON push_endpoint (web_session_id)
    WHERE active = 1 AND web_session_id IS NOT NULL;

CREATE TABLE notification_endpoint_result (
    notification_id INTEGER NOT NULL REFERENCES notification (id) ON DELETE CASCADE,
    endpoint_id INTEGER NOT NULL REFERENCES push_endpoint (id) ON DELETE CASCADE,
    sent INTEGER NOT NULL CHECK (sent IN (0, 1)),
    error TEXT,
    PRIMARY KEY (notification_id, endpoint_id)
);
