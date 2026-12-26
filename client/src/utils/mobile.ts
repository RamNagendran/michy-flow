import type { Rule } from 'antd/es/form'

/** 10-digit Indian mobile number, as the server stores it. */
export const MOBILE_PATTERN = /^[6-9]\d{9}$/

export const mobileRules: Rule[] = [
  { required: true, message: 'Enter the mobile number' },
  { pattern: MOBILE_PATTERN, message: 'Enter a valid 10-digit mobile number' },
]

/** Keeps only digits, so pasted '+91 90807 16503' becomes '9080716503'. */
export function cleanMobile(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}
