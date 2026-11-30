import twitterText from "twitter-text";
import type { Platform } from "./platforms";

export function draftLength(platform: Platform, text: string): number {
  return platform === "x"
    ? twitterText.parseTweet(text).weightedLength
    : text.length;
}
