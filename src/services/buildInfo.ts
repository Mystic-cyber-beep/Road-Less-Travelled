import Constants from 'expo-constants';
import { buildLabel } from '../core/buildInfo';

export function appBuildLabel(): string {
  const extra: any = Constants.expoConfig?.extra ?? {};
  return buildLabel({ version: Constants.expoConfig?.version, build: extra.buildNumber, commit: extra.commit });
}
