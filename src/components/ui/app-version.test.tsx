import appJson from '../../../app.json';

import { byLabel, renderElement } from '@/testUtils';

import { AppVersion } from './app-version';

describe('AppVersion', () => {
  test('by default it shows the version from app.json', async () => {
    const renderer = await renderElement(<AppVersion />);
    const node = byLabel(renderer, `App version ${appJson.expo.version}`);
    expect(node.props.children).toEqual(['Version ', appJson.expo.version]);
  });

  test('it shows a version it is given', async () => {
    const renderer = await renderElement(<AppVersion version="0.4.2" />);
    expect(byLabel(renderer, 'App version 0.4.2')).toBeTruthy();
  });

  test('with no version it renders nothing', async () => {
    const renderer = await renderElement(<AppVersion version={null} />);
    expect(renderer.container.children).toHaveLength(0);
  });
});
