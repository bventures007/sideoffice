import { StoryPage, storyMeta } from "../Story";

/** The story "decide" (rule 23): the agents work, the human decides. Ads that promise it lead here. */
export const generateMetadata = () => storyMeta("decide");

export default function Decide() {
  return <StoryPage story="decide" />;
}
