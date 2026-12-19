/** Shapes returned by the NotifyHub API (see the API docs at /docs). */

export interface Account {
  user: {
    id: string;
    email: string;
    name: string | null;
    emailVerified: boolean;
  };
  tenant: { id: string; name: string };
}

/** POST /v1/auth/session: the token itself is in the httpOnly cookie. */
export interface SessionResponse extends Account {
  expiresAt: string;
}

export interface SignupResponse extends Account {
  message: string;
}

export interface MessageResponse {
  message: string;
}

/** GET /v1/auth/config: what the login and signup pages should offer. */
export interface AuthConfig {
  /** A new account can be created now. */
  signupOpen: boolean;
  /** The server has no account yet: the next signup creates the admin. */
  setupRequired: boolean;
  /** That signup must include the setup code from the server logs (production). */
  setupCodeRequired: boolean;
  /** New accounts must enter an emailed code before they can log in. */
  emailVerificationRequired: boolean;
}
