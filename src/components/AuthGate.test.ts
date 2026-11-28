import { describe, expect, it } from 'vitest';
import { validateAccountInput } from './AuthGate';

const validInput: Parameters<typeof validateAccountInput>[0] = {
  fullName: 'Avery Day',
  email: 'avery@example.com',
  password: 'a-long-password-with-12',
  age: '',
  gender: '',
  genderDescription: '',
};

describe('account creation validation', () => {
  it('allows optional age and gender fields', () => {
    expect(validateAccountInput(validInput)).toBeNull();
  });

  it('rejects invalid ages and weak passwords', () => {
    expect(validateAccountInput({ ...validInput, age: '0' })).toContain('Age');
    expect(validateAccountInput({ ...validInput, password: 'short' })).toContain('12 characters');
  });

  it('requires a self-description only when selected', () => {
    expect(validateAccountInput({ ...validInput, gender: 'self_describe' })).toContain('Describe your gender');
    expect(validateAccountInput({ ...validInput, gender: 'prefer_not_to_say' })).toBeNull();
  });
});
