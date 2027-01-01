import { router } from 'expo-router';
import React, { ComponentRef, ReactNode, Ref, useImperativeHandle, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { ScreenHeader, StatusShield } from './brand';
import { PageBar } from './PageBar';
import { IconName, SquareButton, T } from './ui';

export interface PageScroll { to: (y: number) => void }
/** A page of its own with the same top as the tabs: big plain words on the page's paper, and one way back. */
export function PlainPage({ title, subtitle, label = 'Back', icon = 'chevron-back', home = '/', scroll, hold, children }: { title: string; subtitle?: string; label?: string; icon?: IconName; /** where back goes when this page was opened by a link */ home?: string; /** brings something `y` down the page's own part into view */ scroll?: Ref<PageScroll>; /** a finger is moving a map on it, so the page stays still */ hold?: boolean; children: ReactNode }) {
  const t = useTheme(), { bottom, top } = useSafeAreaInsets(), list = useRef<ComponentRef<typeof ScrollView>>(null), body = useRef(0);
  useImperativeHandle(scroll, () => ({ to: (y) => list.current?.scrollTo({ y: Math.max(0, body.current + y - top - 40), animated: true }) }), [top]);
  const leave = () => (router.canGoBack() ? router.back() : router.dismissTo(home as never));
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView ref={list} scrollEnabled={!hold} contentContainerStyle={{ paddingBottom: bottom + 40 }} keyboardShouldPersistTaps="handled">
        {/* Back is always top left, as on every page you go into; a page you close has its cross on the right */}
        {icon === 'chevron-back' ? <>
          <PageBar title={title} onBack={leave} backLabel={label} />
          {subtitle ? <T style={{ paddingHorizontal: 20, fontSize: 17, lineHeight: 23, fontWeight: '700' }}>{subtitle}</T> : null}
        </> : <ScreenHeader plain title={title} subtitle={subtitle} right={<SquareButton icon={icon} label={label} onPress={leave} />} />}
        <View onLayout={(e) => { body.current = e.nativeEvent.layout.y; }} style={{ paddingHorizontal: 20, paddingTop: 10 }}>{children}</View>
      </ScrollView>
      <StatusShield plain />
    </View>
  );
}
