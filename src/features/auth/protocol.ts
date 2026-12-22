export type SignInOptions = { challenge: string; rpId: string };

export type AddOptions = {
  challenge: string;
  rpId: string;
  siteName: string;
  email: string;
  userHandle: string;
  existing: string[];
};
