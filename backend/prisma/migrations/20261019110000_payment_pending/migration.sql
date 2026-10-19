-- A payment can now exist before the customer has paid: a hosted checkout creates an order first and confirms it afterwards.
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'PENDING';
