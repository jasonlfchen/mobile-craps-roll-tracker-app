import { NativeTabs } from 'expo-router/native-tabs';

import { colors } from '@/theme/tokens';

export default function TabsLayout() {
  return (
    <NativeTabs
      backgroundColor={colors.background}
      indicatorColor={colors.surfaceRaised}
      tintColor={colors.lavender}
      labelStyle={{ selected: { color: colors.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Sessions</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="roll">
        <NativeTabs.Trigger.Label>Roll</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="die.face.5.fill" md="casino" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="stats">
        <NativeTabs.Trigger.Label>Stats</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.bar.fill" md="bar_chart" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="betting">
        <NativeTabs.Trigger.Label>Betting</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="dollarsign.circle.fill" md="paid" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="dice-coach">
        <NativeTabs.Trigger.Label>Dice Coach</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="wand.and.stars" md="auto_awesome" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
