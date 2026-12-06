// Every UI string lives here, so Indonesian can be added as a second object later.
export const S = {
  appName: 'Budget',
  tabs: { home: 'Home', transactions: 'Transactions', budget: 'Budget', portfolio: 'Portfolio', more: 'More' },
  add: 'Add',
  addLabel: 'Add an entry',
  more: { history: 'History', loans: 'Loans', settings: 'Settings', connection: 'API connection' },
  soon: 'This screen arrives in a later milestone.',
  setup: {
    title: 'Connect to your workbook',
    intro: 'Paste the web app URL and the token from the Apps Script project. Both stay on this phone.',
    url: 'API URL',
    urlHint: 'Ends in /exec',
    token: 'Token',
    save: 'Test and save',
    testing: 'Testing…',
    connected: (wallets: number) => `Connected. The workbook has ${wallets} wallets.`,
    badUrl: 'The URL must start with https://',
    disconnect: 'Forget this connection',
  },
  errors: {
    UNAUTHORIZED: 'The token was refused. Check it and try again.',
    OFFLINE: "Couldn't reach the API. Check the URL and your connection.",
    BAD_RESPONSE: "The API didn't answer with JSON. Check the URL ends in /exec and the web app is deployed.",
    BUSY: 'The workbook is busy. Try again in a moment.',
    UNCONFIGURED: 'Set up the API connection first.',
    generic: 'Something went wrong.',
  } as Record<string, string>,
};
