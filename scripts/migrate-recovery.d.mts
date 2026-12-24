export declare function localMigrationNames(): Set<string>;
export declare function failedMigrationFromOutput(output: string): string | null;
export declare function isTombstoneMigration(name: string | null, localNames?: Set<string>): boolean;
