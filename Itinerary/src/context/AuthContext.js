import { createContext, useEffect, useReducer } from "react";

const ACCOUNTS_KEY = "travel_accounts";
const ACTIVE_ROLE_KEY = "travel_active_role";

const loadAccounts = () => {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const loadActiveRole = () => {
  return localStorage.getItem(ACTIVE_ROLE_KEY) || null;
};

const initial_state = {
  accounts: loadAccounts(),
  activeRole: loadActiveRole(),
  loading: false,
  error: null,
};

export const AuthContext = createContext(initial_state);

const AuthReducer = (state, action) => {
  switch (action.type) {
    case "LOGIN_START":
      return { ...state, loading: true, error: null };

    case "LOGIN_SUCCESS": {
      const account = action.payload;
      const role = account.role;
      const newAccounts = { ...state.accounts, [role]: account };
      return {
        ...state,
        accounts: newAccounts,
        activeRole: role,
        loading: false,
        error: null,
      };
    }

    case "LOGIN_FAILURE":
      return { ...state, loading: false, error: action.payload };

    case "SWITCH_ROLE": {
      const role = action.payload;
      return {
        ...state,
        activeRole: role,
        loading: false,
        error: null,
      };
    }

    case "LOGOUT":
      return {
        accounts: {},
        activeRole: null,
        loading: false,
        error: null,
      };

    case "REGISTER_SUCCESS":
      return { ...state, loading: false, error: null };

    case "REGISTER_FAILURE":
      return { ...state, loading: false, error: action.payload };

    case "UPDATE_USER": {
      const updated = action.payload;
      const role = updated.role || state.activeRole;
      if (!role) return state;
      const newAccounts = { ...state.accounts, [role]: { ...state.accounts[role], ...updated } };
      return { ...state, accounts: newAccounts };
    }

    default:
      return state;
  }
};

export const AuthContextProvider = ({ children }) => {
  const [state, dispatch] = useReducer(AuthReducer, initial_state);

  const currentUser = state.activeRole ? state.accounts[state.activeRole] || null : null;

  useEffect(() => {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(state.accounts));
    if (state.activeRole) {
      localStorage.setItem(ACTIVE_ROLE_KEY, state.activeRole);
    } else {
      localStorage.removeItem(ACTIVE_ROLE_KEY);
    }
  }, [state.accounts, state.activeRole]);

  return (
    <AuthContext.Provider
      value={{
        user: currentUser,
        accounts: state.accounts,
        activeRole: state.activeRole,
        loading: state.loading,
        error: state.error,
        dispatch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
