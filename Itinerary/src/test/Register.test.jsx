import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Register from "../Pages/Register";
import { AuthContext } from "../context/AuthContext";

// Mocks 

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: () => mockNavigate,
}));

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

function renderRegister(queryString = "") {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[`/register${queryString}`]}>
        <Register />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

/** Stable #id selectors — matches Register.jsx */
async function getRegisterFormInputs() {
  await waitFor(
    () => {
      expect(document.querySelector("#username")).toBeTruthy();
      expect(document.querySelector("#email")).toBeTruthy();
      expect(document.querySelector("#password")).toBeTruthy();
    },
    RTL_WAIT
  );
  return {
    usernameInput: document.querySelector("#username"),
    emailInput: document.querySelector("#email"),
    passwordInput: document.querySelector("#password"),
  };
}

async function fillForm({ username = "Yannes", email = "yannes@test.com", password = "password123" } = {}) {
  const { usernameInput, emailInput, passwordInput } = await getRegisterFormInputs();
  await act(async () => {
    fireEvent.change(usernameInput, {
      target: { id: "username", value: username },
    });
    fireEvent.change(emailInput, {
      target: { id: "email", value: email },
    });
    fireEvent.change(passwordInput, {
      target: { id: "password", value: password },
    });
  });
}

// Tests 

describe("Register — unit tests (rendering)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders the Register heading", () => {
    renderRegister();
    expect(screen.getByRole("heading", { name: /register/i })).toBeInTheDocument();
  });

  it("renders username, email, and password input fields", async () => {
    renderRegister();
    await waitFor(() => {
      expect(document.querySelector("#username")).toBeInTheDocument();
      expect(document.querySelector("#email")).toBeInTheDocument();
      expect(document.querySelector("#password")).toBeInTheDocument();
    }, RTL_WAIT);
  });

  it("renders the Create Account submit button", () => {
    renderRegister();
    expect(
      screen.getByRole("button", { name: /create account/i })
    ).toBeInTheDocument();
  });

  it("renders Tourist and Tour Guide role selection buttons", () => {
    renderRegister();
    expect(screen.getByRole("button", { name: /tourist/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tour guide/i })).toBeInTheDocument();
  });

  it("defaults to Tourist role on load", () => {
    renderRegister();
    expect(screen.getByRole("button", { name: /tourist/i })).toHaveClass("active");
    expect(screen.getByRole("button", { name: /tour guide/i })).not.toHaveClass("active");
  });

  it("switches active role to Tour Guide when clicked", () => {
    renderRegister();
    fireEvent.click(screen.getByRole("button", { name: /tour guide/i }));
    expect(screen.getByRole("button", { name: /tour guide/i })).toHaveClass("active");
    expect(screen.getByRole("button", { name: /tourist/i })).not.toHaveClass("active");
  });

  it("pre-selects Guide role when ?preselect=guide is in the URL", () => {
    renderRegister("?preselect=guide");
    expect(screen.getByRole("button", { name: /tour guide/i })).toHaveClass("active");
  });

  it("shows an email validation error for an invalid email", async () => {
    renderRegister();
    const { emailInput } = await getRegisterFormInputs();
    fireEvent.change(emailInput, {
      target: { id: "email", value: "not-an-email" },
    });
    expect(screen.getByText(/please enter a valid email/i)).toBeInTheDocument();
  });

  it("does not show the email validation error for a valid email", async () => {
    renderRegister();
    const { emailInput } = await getRegisterFormInputs();
    fireEvent.change(emailInput, {
      target: { id: "email", value: "valid@example.com" },
    });
    expect(
      screen.queryByText(/please enter a valid email/i)
    ).not.toBeInTheDocument();
  });

  it("toggles password visibility when the eye icon is clicked", async () => {
    renderRegister();
    const { passwordInput } = await getRegisterFormInputs();
    expect(passwordInput).toHaveAttribute("type", "password");

    const eyeIcon = passwordInput.nextSibling;
    fireEvent.click(eyeIcon);
    expect(passwordInput).toHaveAttribute("type", "text");
  });

  it("renders a link to the Login page", () => {
    renderRegister();
    expect(screen.getByRole("link", { name: /login/i })).toBeInTheDocument();
  });
});

describe("Register — integration tests (API behaviour)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  it("dispatches REGISTER_SUCCESS and redirects to /login on success", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: "Registered successfully" }),
    });

    renderRegister();
    await fillForm();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    });

    await waitFor(
      () => expect(mockDispatch).toHaveBeenCalledWith({ type: "REGISTER_START" }),
      RTL_WAIT
    );
    await waitFor(
      () =>
        expect(mockDispatch).toHaveBeenCalledWith({
          type: "REGISTER_SUCCESS",
          payload: expect.anything(),
        }),
      RTL_WAIT
    );

    expect(
      await screen.findByText(/registration successful/i, RTL_WAIT)
    ).toBeInTheDocument();

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/login"), RTL_WAIT);
  });

  it("sends the correct role in the request body", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });

    renderRegister();
    await fillForm();

    // Switch to Tour Guide before submitting (separate act so role state commits)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /tour guide/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    });

    await waitFor(() => expect(global.fetch).toHaveBeenCalled(), RTL_WAIT);

    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.role).toBe("guide");
  });

  it("shows an error message when the API returns a non-ok response", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: "Email already in use" }),
    });

    renderRegister();
    await fillForm();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    });

    expect(
      await screen.findByText("Email already in use", RTL_WAIT)
    ).toBeInTheDocument();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: "REGISTER_FAILURE",
      payload: "Email already in use",
    });
  });

  it("shows a generic error message when fetch throws a network error", async () => {
    global.fetch.mockRejectedValueOnce(new Error("Network error"));

    renderRegister();
    await fillForm();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    });

    expect(
      await screen.findByText(/an error occurred while registering/i, RTL_WAIT)
    ).toBeInTheDocument();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: "REGISTER_FAILURE",
      payload: "Network error",
    });
  });
});
