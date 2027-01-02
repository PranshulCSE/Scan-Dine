// Saves the two login tokens in the browser (localStorage).
//  - customer token: given when a guest joins a table, valid for that visit
//  - admin token:    given when staff log in
// Every read/write is wrapped in try/catch because localStorage can be blocked
// (e.g. private mode), and the app should not crash because of that.

const CUSTOMER_KEY = "scandine_customer_token";
const ADMIN_KEY = "scandine_admin_token";

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key, value) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* ignore: storage not available */
  }
};

export const getCustomerToken = () => read(CUSTOMER_KEY);
export const setCustomerToken = (token) => write(CUSTOMER_KEY, token);

export const getAdminToken = () => read(ADMIN_KEY);
export const setAdminToken = (token) => write(ADMIN_KEY, token);
