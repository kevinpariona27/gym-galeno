declare module 'virtual:public-catalog-docs' {
  const catalog: {
    method: string;
    endpoint: string;
    status: string;
    mediaType: string;
    schema: unknown;
  };
  export default catalog;
}
