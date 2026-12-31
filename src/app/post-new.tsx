import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { PostcardMaker } from '../components/PostcardMaker';

/** Post a photo in the Feed: the photo first, then where it was, then one promise. Sample community only (services/communityTest.ts). */
export default function NewPost() {
  const { q, journey } = useLocalSearchParams<{ q?: string; journey?: string }>();
  return <PostcardMaker feed find={q} journey={journey} />;
}
