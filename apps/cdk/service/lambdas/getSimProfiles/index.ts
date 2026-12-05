import { Duration } from "aws-cdk-lib";
import { LambdaProps } from "../../../models/stack";
import { TeamBuilderLambda } from "../../constructs/TeamBuilderLambda";

export default ({ props, construct }: LambdaProps) => {
	const functionName = "getSimProfiles";
	const {
		appName = "team-builder",
		deploymentType = "development",
	} = props;
	const mainTableName = `${appName}-${deploymentType}-main`;

	const { lambdaFunction } = new TeamBuilderLambda(construct, functionName, {
		functionName,
		stackProps: props,
		memorySize: 1024,
		timeout: Duration.seconds(15),
		environment: {
			MAIN_TABLE_NAME: mainTableName,
			staticDataBucket: `${appName}-${deploymentType}-static-data`,
			assetsBucket: `${appName}-${deploymentType}-assets`,
		},
	});

	return lambdaFunction;
};
