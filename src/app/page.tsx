import { StoryPage, storyMeta } from "./Story";

/** The landing page is the story "control" (rule 23); heartbeat and decide have pages of their own, "How it works" the rest. */
export const generateMetadata = () => storyMeta("control");

export default function Landing() {
  return <StoryPage story="control" />;
}
