export const canAccessBlockD = (roles = []) =>
  roles.some((role) => ['FACULTY', 'DEPARTMENT_HEAD', 'ADMIN'].includes(role));

export const isBlockD = (resource) =>
  resource?.block === 'BLOCK_D' || resource?.location?.block === 'BLOCK_D' ||
  /block\s*d\b|innovation\s*cent(er|re)/i.test(resource?.location?.building || '');

export const blockDExclusions = [
  { block: 'BLOCK_D' },
  { 'location.block': 'BLOCK_D' },
  { 'location.building': /block\s*d\b|innovation\s*cent(er|re)/i },
];
