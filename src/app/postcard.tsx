import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { PostcardMaker } from '../components/PostcardMaker';

/** A finished trip's postcard: made here, and sent only by the person whose trip it is. */
export default function Postcard() {
  const { journey, lead } = useLocalSearchParams<{ journey?: string; lead?: string }>();
  return <PostcardMaker journey={journey} lead={lead === 'map' || lead === 'photo' ? lead : undefined} />;
}
