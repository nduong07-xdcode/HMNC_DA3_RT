from models.common.estimators import forest, pipeline


def fit(x, y, times):
    return pipeline(forest()).fit(x, y)
