import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, ScrollViewProps, TextInput, View } from 'react-native';

export interface KeyboardScrollHandle { reveal: () => void; top: () => void }

/**
 * A scroll view that keeps what you're typing in view above the keyboard, on Android (where the
 * app draws edge to edge, so the window isn't simply resized) and iOS: it adds the keyboard's
 * height below the content and scrolls the focused field up near the top third of the screen.
 */
export const KeyboardScroll = forwardRef<KeyboardScrollHandle, ScrollViewProps & { children: React.ReactNode }>(function KeyboardScroll({ children, contentContainerStyle, ...rest }, ref) {
  const scroll = useRef<any>(null);
  const inner = useRef<any>(null);
  const [kb, setKb] = useState(0);

  const reveal = useCallback(() => {
    const input = (TextInput as any).State?.currentlyFocusedInput?.();
    if (!input || !inner.current) return;
    try {
      input.measureLayout(inner.current, (_x: number, y: number) => {
        scroll.current?.scrollTo({ y: Math.max(0, y - 140), animated: true });
      }, () => {});
    } catch { /* the field isn't inside this scroll view */ }
  }, []);
  useImperativeHandle(ref, () => ({ reveal, top: () => scroll.current?.scrollTo({ y: 0, animated: false }) }), [reveal]);

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      setKb(e.endCoordinates.height);
      setTimeout(reveal, Platform.OS === 'ios' ? 250 : 80);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => { show.remove(); hide.remove(); };
  }, [reveal]);

  return (
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'} {...rest}
      contentContainerStyle={contentContainerStyle}>
      <View ref={inner} collapsable={false} style={{ gap: (contentContainerStyle as any)?.gap }}>
        {children}
      </View>
      <View style={{ height: kb }} />
    </ScrollView>
  );
});

/** For a text field inside a KeyboardScroll: when it's focused while the keyboard is already open, bring it into view. */
export function revealOnFocus(scroll: React.RefObject<KeyboardScrollHandle | null>) {
  return { onFocus: () => setTimeout(() => scroll.current?.reveal(), 120) };
}

/** The keyboard's height while it's open (0 when closed), for layouts the window doesn't resize (Android modals). */
export function useKeyboardHeight(hideDelayMs = 0): number {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => { if (timer) clearTimeout(timer); setKb(e.endCoordinates.height); });
    // a tap on a list row can close the keyboard: dropping the layout at once would move the row away
    // from the finger and Android would cancel the tap, so the drop can wait a moment
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      if (timer) clearTimeout(timer);
      if (hideDelayMs) timer = setTimeout(() => setKb(0), hideDelayMs); else setKb(0);
    });
    return () => { show.remove(); hide.remove(); if (timer) clearTimeout(timer); };
  }, [hideDelayMs]);
  return kb;
}
