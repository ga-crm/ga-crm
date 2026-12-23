/** What the hub asks for in the address: untrusted, so anything the API would refuse is dropped here. */
export function readHubRequest(params: URLSearchParams): { state: string; codeChallenge: string } | null {
  const state = params.get('state') ?? ''
  const codeChallenge = params.get('code_challenge') ?? ''
  if (state.length < 8 || state.length > 512 || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) return null
  return { state, codeChallenge }
}
