// Same as proxy.config.mjs, with the API server taken from the environment.
const target = process.env.CLEARML_API_URL || `http://localhost:${process.env.CLEARML_DEV_PORT || 8009}`;
const path = '/service/1/api';

export default {
  [path]: {
    target,
    secure: true,
    changeOrigin: true,
    cookieDomainRewrite: 'localhost',
    logLevel: 'debug',
    pathRewrite: {
      [`^${path}`]: ''
    }
  }
};
