/** The password rules, checked while someone types. The server checks them again. */
export function usePasswordStrength(password: string, passwordConfirm: string) {
  const requirements = [
    { valid: password.length >= 8, text: "At least 8 characters" },
    { valid: /[a-z]/.test(password), text: "One lowercase letter" },
    { valid: /[A-Z]/.test(password), text: "One uppercase letter" },
    { valid: /\d/.test(password), text: "One number" },
    { valid: /[^A-Za-z0-9]/.test(password), text: "One special character" },
  ]

  const passwordsMatch = passwordConfirm.length > 0 && password === passwordConfirm

  return {
    requirements,
    mismatch: passwordConfirm.length > 0 && !passwordsMatch ? "The two passwords are different." : undefined,
    canSubmit: passwordsMatch && requirements.every((requirement) => requirement.valid),
  }
}
