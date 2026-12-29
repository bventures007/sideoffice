/**
 * Whether this server is someone's own installation (rule 44) rather than the cloud. Read when asked, on the server,
 * never at build time, so one build serves both; client code gets what follows from it as a prop.
 */
export const selfHost = () => process.env.SELF_HOST === "1";
