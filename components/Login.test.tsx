import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, vi, expect, beforeEach } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import Login from './Login';

const mockFetch = vi.fn();
globalThis.fetch = mockFetch as unknown as typeof fetch;

describe('Login Component', () => {
  const handleLoginSuccess = vi.fn();
  const handleBack = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    i18n.changeLanguage('en');
  });

  it('renders the initial role selection view correctly', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <Login onLoginSuccess={handleLoginSuccess} onBack={handleBack} />
      </I18nextProvider>
    );

    expect(screen.getByText('Login / Register')).toBeInTheDocument();
    expect(screen.getByText('As a Patient')).toBeInTheDocument();
    expect(screen.getByText('As a Doctor')).toBeInTheDocument();
    expect(screen.getByText('As Admin / Hospital')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue as Guest/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Change Language/i })).toBeInTheDocument();
  });

  it('shows a validation error if the phone number is invalid on submission', async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <Login onLoginSuccess={handleLoginSuccess} onBack={handleBack} />
      </I18nextProvider>
    );

    await user.click(screen.getByText('As a Patient'));
    await user.type(screen.getByPlaceholderText('John Doe'), 'Aarav Sharma');
    await user.type(screen.getByPlaceholderText('9876543210'), '12345');
    await user.click(screen.getByRole('button', { name: /Get OTP Code/i }));

    expect(
      await screen.findByText('Please enter a valid 10-digit mobile number.')
    ).toBeInTheDocument();
    expect(handleLoginSuccess).not.toHaveBeenCalled();
  });

  it('proceeds to OTP step when valid patient details are provided', async () => {
    const user = userEvent.setup();
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: 'Verification code generated (Demo Mode).' }),
    });

    render(
      <I18nextProvider i18n={i18n}>
        <Login onLoginSuccess={handleLoginSuccess} onBack={handleBack} />
      </I18nextProvider>
    );

    await user.click(screen.getByText('As a Patient'));
    await user.type(screen.getByPlaceholderText('John Doe'), 'Aarav Sharma');
    await user.type(screen.getByPlaceholderText('9876543210'), '9876543210');
    await user.click(screen.getByRole('button', { name: /Get OTP Code/i }));

    expect(await screen.findByText('Verify Identity')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('000000')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Verify & Start Triage/i })).toBeInTheDocument();
  });

  it('completes patient login after OTP verification', async () => {
    const user = userEvent.setup();
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ message: 'Verification code sent.' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          token: 'mock-jwt-token',
          user: { name: 'Aarav Sharma', phone: '9876543210', role: 'PATIENT' },
        }),
      });

    render(
      <I18nextProvider i18n={i18n}>
        <Login onLoginSuccess={handleLoginSuccess} onBack={handleBack} />
      </I18nextProvider>
    );

    await user.click(screen.getByText('As a Patient'));
    await user.type(screen.getByPlaceholderText('John Doe'), 'Aarav Sharma');
    await user.type(screen.getByPlaceholderText('9876543210'), '9876543210');
    await user.click(screen.getByRole('button', { name: /Get OTP Code/i }));

    const otpInput = await screen.findByPlaceholderText('000000');
    await user.type(otpInput, '123456');
    await user.click(screen.getByRole('button', { name: /Verify & Start Triage/i }));

    expect(handleLoginSuccess).toHaveBeenCalledWith({
      token: 'mock-jwt-token',
      user: { name: 'Aarav Sharma', phone: '9876543210', role: 'PATIENT' },
    });
  });
});
