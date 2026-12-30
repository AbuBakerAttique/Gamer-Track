-- Tells the API to reload its list of functions, so public_chain_data (20261225200000_global_chain.sql)
-- can be called. Changes no data.
notify pgrst, 'reload schema';
