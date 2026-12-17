ALTER TABLE "Territory" ALTER COLUMN source DROP NOT NULL;
ALTER TABLE "Activity" ADD CONSTRAINT valid_category CHECK(category IN ('RUN','WALK','CYCLE'));
ALTER TABLE "Activity" ADD CONSTRAINT valid_verification CHECK(verification IN ('PENDING','VERIFIED','FLAGGED','REJECTED'));
ALTER TABLE "Spot" ADD CONSTRAINT valid_visibility CHECK(visibility IN ('PUBLIC','PRIVATE','UNLISTED'));
ALTER TABLE "UserCell" ADD CONSTRAINT positive_visits CHECK("visitCount">0) NOT VALID;