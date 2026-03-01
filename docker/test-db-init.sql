-- Create test database
CREATE DATABASE metrostudio_test;

-- Connect to the test database
\c metrostudio_test

-- Add any extensions or initial configuration needed for tests here
CREATE EXTENSION IF NOT EXISTS "uuid-ossp"; 