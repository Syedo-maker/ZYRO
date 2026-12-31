-- Questions and reports sent from the contact page land in the same inbox as feedback, without stars.
ALTER TABLE "Feedback" ALTER COLUMN "rating" DROP NOT NULL;
