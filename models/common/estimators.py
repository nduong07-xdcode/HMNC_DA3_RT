from sklearn.ensemble import ExtraTreesRegressor, HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline


def forest():
    return RandomForestRegressor(n_estimators=32, max_depth=13, min_samples_leaf=8,
                                 max_features=0.85, max_samples=0.38, n_jobs=3, random_state=42)


def members():
    return [("rf", forest()),
            ("extra", ExtraTreesRegressor(n_estimators=32, max_depth=15, min_samples_leaf=8,
                                         n_jobs=3, random_state=42)),
            ("hgb", HistGradientBoostingRegressor(max_iter=135, learning_rate=0.09,
                                                  early_stopping=False, random_state=42))]


def pipeline(estimator):
    return make_pipeline(SimpleImputer(strategy="median"), estimator)
