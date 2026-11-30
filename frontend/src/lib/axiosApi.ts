import axios from 'axios'

export const axiosApi = axios.create({
  headers: { Accept: 'application/json' },
})
