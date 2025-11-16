function formatDateToDDMMYYYY(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function formatDate(dateString: string): string {
  const date = new Date(dateString);
  if (!isNaN(date.getTime())) {
    return formatDateToDDMMYYYY(date);
  }
  return dateString;
}

export function formatAmount(amount: number | string): string {
  return parseFloat(String(amount)).toFixed(2);
}

export function getAmountClass(amount: number | string): string {
  return parseFloat(String(amount)) >= 0 ? 'positive' : 'negative';
}

