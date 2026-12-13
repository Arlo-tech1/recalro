# Private Library cleanup

Deployed as `recalro-library-cleanup` on Recalro. The function uses a 256-bit random secret stored only in Vault; the database verifies that secret and the service-role JWT before returning cleanup candidates. Deploy with gateway JWT verification disabled because the function authenticates using its own secret header and privileged RPC. Never expose the Vault secret or service-role key to a browser.

The live project has an active daily cron job at 02:15 UTC. For another environment, configure the same function and Vault-backed POST job using that environment's project URL. Do not copy secrets from production. The job recovers verified pending documents older than 24 hours, clears pending metadata without an object, and removes orphan files older than seven days via the Storage API. It never deletes ready documents. Pending objects with inconsistent sizes require manual investigation.
