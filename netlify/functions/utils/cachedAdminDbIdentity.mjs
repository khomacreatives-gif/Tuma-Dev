/**
 * Return the cached client only when its private identity metadata is complete
 * and matches the current validated configuration.
 */
export function getMatchingCachedAdminDb(client, cachedIdentity, currentIdentity) {
  if (!client) return null;
  if (
    !cachedIdentity ||
    typeof cachedIdentity.fingerprint !== 'string' ||
    !cachedIdentity.fingerprint ||
    !['deployed', 'emulator'].includes(cachedIdentity.mode) ||
    typeof cachedIdentity.projectId !== 'string' ||
    !cachedIdentity.projectId ||
    cachedIdentity.fingerprint !== currentIdentity.fingerprint ||
    cachedIdentity.mode !== currentIdentity.mode ||
    cachedIdentity.projectId !== currentIdentity.projectId
  ) {
    return null;
  }
  return client;
}
