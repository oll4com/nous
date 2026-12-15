/**
 * Whether Task runs sends the reader back to the conversation after a failed read. 403: not an ADMIN. 404: the multi-user ownership
 * check answers a USER 404 before the route (a USER device check, 0.6.6), so a 404 leaves only once /me said not ADMIN
 * (`admin === false`); an ADMIN, or a reader /me has not answered for yet, keeps «Task runs need a newer SpaceApp.».
 */
export const leavesTaskRuns = (status: number, admin: boolean | null) => status === 403 || (status === 404 && admin === false);
