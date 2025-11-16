function formatDateToDDMMYYYY(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function formatDate(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    if (!isNaN(date.getTime())) {
      return formatDateToDDMMYYYY(date);
    }
  } catch (e) {
    // Fall through to return string as-is
  }
  return dateStr;
}

export function formatAmount(amount: number): string {
  if (typeof amount === 'number') {
    return amount.toFixed(2);
  }
  return String(amount);
}

export function amountClass(amount: number): string {
  return amount >= 0 ? 'positive' : 'negative';
}

export function dateISO(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    if (!isNaN(date.getTime())) {
      return date.toISOString().split('T')[0]; // Returns YYYY-MM-DD
    }
  } catch (e) {
    // Fall through to return string as-is
  }
  return dateStr.split('T')[0]; // Try to extract YYYY-MM-DD from ISO string
}


