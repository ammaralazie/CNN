import fs from 'fs';

interface TrainedFilters {
    one: number[][];
    two: number[][];
}

export default (filters: TrainedFilters) => {
    fs.writeFileSync(
        './utils/trained-filters.json',
        JSON.stringify(filters, null, 2),
        'utf-8'
    );
};