import { Linking as browserLinking } from 'react-native-web';

export * from 'react-native-web';

export const Linking = Object.create(browserLinking);
Linking.openURL = (value, ...args) => {
  const url = new URL(value, location.href);
  if (url.origin === 'https://discord.com' && url.pathname === '/oauth2/authorize') {
    // A same-window navigation after the API call does not depend on popup permission.
    location.assign(url.href);
    return Promise.resolve();
  }
  return browserLinking.openURL(value, ...args);
};
