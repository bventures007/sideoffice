-- Accounts that existed before packages were introduced get the same trial as a new account, counted from
-- the day this runs: without it they would fall under the Start package's limits overnight.
UPDATE "workspaces" SET "trial_until" = now() + interval '30 days' WHERE "trial_until" IS NULL;
