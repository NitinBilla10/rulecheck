import axios from 'axios';
import debounce from 'lodash/debounce';

export async function fetchData() {
  return debounce(() => axios.get('/api/data'), 100)();
}
