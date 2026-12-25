import 'dotenv/config';
import sql from 'mssql';

const config = process.env.DB_TRUSTED === 'true'
  ? {
      server: process.env.DB_SERVER || 'localhost',
      database: process.env.DB_DATABASE || 'banquet_db',
      driver: 'msnodesqlv8',
      options: {
        trustedConnection: true,
        trustServerCertificate: true,
        encrypt: false
      }
    }
  : {
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      server: process.env.DB_SERVER || 'localhost',
      database: process.env.DB_DATABASE || 'banquet_db',
      options: {
        encrypt: false,
        trustServerCertificate: true
      }
    };

export const poolPromise = new sql.ConnectionPool(config)
  .connect()
  .then(pool => {
    console.log('SQL Server connected');
    return pool;
  })
  .catch(err => {
    console.error('SQL connection error:', err);
    throw err;
  });

export { sql };