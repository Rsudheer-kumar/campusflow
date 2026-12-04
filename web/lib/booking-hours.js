function hourOptions(firstHour) {
  return Array.from({ length: 12 }, (_, index) => {
    const hour = String(firstHour + index).padStart(2, "0");
    return { value: `${hour}:00`, label: `${hour} h` };
  });
}

export const bookingStartHours = hourOptions(8);
export const bookingEndHours = hourOptions(9);
