import { StoryPage, storyMeta } from "../Story";

/** The story "heartbeat" (rule 23): the company's pulse on the phone. Ads that promise it lead here. */
export const generateMetadata = () => storyMeta("heartbeat");

export default function Heartbeat() {
  return <StoryPage story="heartbeat" />;
}
