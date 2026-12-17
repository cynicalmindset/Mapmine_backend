BEGIN;
LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE;
WITH numbered AS (SELECT id,row_number() over(order by "createdAt",id) AS n FROM "User")
UPDATE "User" SET signup=numbered.n FROM numbered WHERE numbered.id="User".id;
CREATE UNIQUE INDEX signup_unique ON "User"(signup);
CREATE TABLE "SignupCounter"(id int PRIMARY KEY, total int NOT NULL);
INSERT INTO "SignupCounter" SELECT 1,count(*) FROM "User";
CREATE FUNCTION allocate_signup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE "SignupCounter" SET total=total+1 WHERE id=1 RETURNING total INTO NEW.signup;
 RETURN NEW;
END $$;
CREATE TRIGGER assign_signup BEFORE INSERT ON "User" FOR EACH ROW EXECUTE FUNCTION allocate_signup();
INSERT INTO "Job"(kind,value) SELECT 'badge',id FROM "User" WHERE signup<=100;
CREATE INDEX job_due ON "Job"(due,id) WHERE tries<8;
CREATE INDEX activity_rank ON "Activity"(verification,"endedAt","userId");
CREATE INDEX spot_author ON "Spot"(author,id);
CREATE INDEX territory_owner ON "Territory"(owner);
CREATE INDEX ownership_history ON "Ownership"(territory,id);
CREATE INDEX cell_extent ON "UserCell"("userId",lat,lng);
CREATE INDEX user_session ON "Session"("userId",family,"revokedAt");
COMMIT;