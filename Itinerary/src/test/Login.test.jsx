import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "../Pages/Login";
import { AuthContext } from "../context/AuthContext";

// Mocks 

// Mock react-router-dom's useNavigate so we can assert redirects
const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

// Mock the config so BASE_URL is always defined in tests
jest.mock("../utils/config", () => ({
  BASE_URL: "http://localhost:5000/api/v1",
}));

// Helpers 

const mockDispatch = jest.fn();

const authValue = {
  user: null,
  dispatch: mockDispatch,
};

const RTL_WAIT = { timeout: 10000 };

function renderLogin() {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={["/login"]}>
        <Login />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

/** Prefer stable #id selectors — matches Login.jsx; avoids placeholder-only flakes in CI */
async function getLoginFormInputs() {
  await waitFor(
    () => {
      const email = document.querySelector("#email");
      const password = document.querySelector("#password");
      expect(email).toBeTruthy();
      expect(password).toBeTruthy();
    },
    RTL_WAIT
  );
  return {
    emailInput: document.querySelector("#email"),
    passwordInput: document.querySelector("#password"),
  };
}

async function fillAndSubmit(email, password) {
  const { emailInput, passwordInput } = await getLoginFormInputs();
  await act(async () => {
    fireEvent.change(emailInput, {
      target: { id: "email", value: email },
    });
    fireEvent.change(passwordInput, {
      target: { id: "password", value: password },
    });
    fireEvent.click(screen.getByRole("button", { name: /login/i }));
  });
}

// Tests 

describe("Login — unit tests (rendering)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders the Login heading", () => {
    renderLogin();
    expect(screen.getByRole("heading", { name: /login/i })).toBeInTheDocument();
  });

  it("renders email and password input fields", async () => {
    renderLogin();
    await waitFor(() => {
      expect(document.querySelector("#email")).toBeInTheDocument();
      expect(document.querySelector("#password")).toBeInTheDocument();
    }, RTL_WAIT);
  });

  it("renders the Login submit button", () => {
    renderLogin();
    expect(screen.getByRole("button", { name: /login/i })).toBeInTheDocument();
  });

  it("renders a link to the Register page", () => {
    renderLogin();
    expect(screen.getByRole("link", { name: /register/i })).toBeInTheDocument();
  });

  it("toggles password visibility when the eye icon is clicked", async () => {
    renderLogin();
    const { passwordInput } = await getLoginFormInputs();
    expect(passwordInput).toHaveAttribute("type", "password");

    // The eye icon sits next to the password input — find it by its parent
    const eyeIcon = passwordInput.nextSibling;
    fireEvent.click(eyeIcon);

    expect(passwordInput).toHaveAttribute("type", "text");
  });
});

describe("Login — integration tests (API behaviour)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  it("dispatches LOGIN_SUCCESS and redirects tourist to / on valid credentials", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        token: "fake-token",
        role: "tourist",
        username: "Yannes",
      }),
    });

    renderLogin();
    await fillAndSubmit("yannes@test.com", "password123");

    await waitFor(
      () => expect(mockDispatch).toHaveBeenCalledWith({ type: "LOGIN_START" }),
      RTL_WAIT
    );
    await waitFor(
      () =>
        expect(mockDispatch).toHaveBeenCalledWith({
          type: "LOGIN_SUCCESS",
          payload: expect.objectContaining({ role: "tourist" }),
        }),
      RTL_WAIT
    );

    expect(await screen.findByText(/login successful/i, RTL_WAIT)).toBeInTheDocument();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/"), {
      ...RTL_WAIT,
    });
  });

  it("dispatches LOGIN_SUCCESS and redirects guide to /tour-guide/pending", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        token: "guide-token",
        role: "guide",
        username: "GuideUser",
      }),
    });

    renderLogin();
    await fillAndSubmit("guide@test.com", "password123");

    await waitFor(
      () =>
        expect(mockDispatch).toHaveBeenCalledWith({
          type: "LOGIN_SUCCESS",
          payload: expect.objectContaining({ role: "guide" }),
        }),
      RTL_WAIT
    );

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/tour-guide/pending"), {
      ...RTL_WAIT,
    });
  });

  it("shows an error message when the API returns a non-ok response", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: "Invalid email or password" }),
    });

    renderLogin();
    await fillAndSubmit("wrong@test.com", "wrongpassword");

    expect(
      await screen.findByText("Invalid email or password", RTL_WAIT)
    ).toBeInTheDocument();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: "LOGIN_FAILURE",
      payload: "Invalid email or password",
    });
  });

  it("shows a generic error message when fetch throws a network error", async () => {
    global.fetch.mockRejectedValueOnce(new Error("Network error"));

    renderLogin();
    await fillAndSubmit("yannes@test.com", "password123");

    expect(
      await screen.findByText(/an error occurred while logging in/i, RTL_WAIT)
    ).toBeInTheDocument();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: "LOGIN_FAILURE",
      payload: "Network error",
    });
  });

  it("shows role-selection cards when the API returns multiRole: true", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        multiRole: true,
        roles: [
          { role: "tourist", username: "Yannes Tourist" },
          { role: "guide", username: "Yannes Guide" },
        ],
      }),
    });

    renderLogin();
    await fillAndSubmit("dual@test.com", "password123");

    expect(
      await screen.findByText(/multiple accounts found/i, RTL_WAIT)
    ).toBeInTheDocument();
    expect(screen.getByText("Yannes Tourist")).toBeInTheDocument();
    expect(screen.getByText("Yannes Guide")).toBeInTheDocument();
  });

  it("goes back to the login form when Back is clicked in role-selection", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        multiRole: true,
        roles: [{ role: "tourist", username: "Yannes" }],
      }),
    });

    renderLogin();
    await fillAndSubmit("dual@test.com", "password123");

    await screen.findByText(/multiple accounts found/i, RTL_WAIT);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /back/i }));
    });

    expect(screen.getByRole("button", { name: /login/i })).toBeInTheDocument();
    expect(screen.queryByText(/multiple accounts found/i)).not.toBeInTheDocument();
  });
});
