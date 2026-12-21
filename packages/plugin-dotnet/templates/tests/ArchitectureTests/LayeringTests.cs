// Sample NetArchTest.Rules layering tests (autopm-dotnet). Rename Shop.* to your namespaces.
// API used: Types.InAssembly(...).That().ResideInNamespace(...).ShouldNot().HaveDependencyOn(...)
//           .GetResult() -> TestResult.IsSuccessful / FailingTypeNames
using System.Reflection;
using NetArchTest.Rules;
using Xunit;

namespace Shop.ArchitectureTests;

public class LayeringTests
{
    private const string Domain = "Shop.Domain";
    private const string Application = "Shop.Application";
    private const string Infrastructure = "Shop.Infrastructure";
    private const string Api = "Shop.Api";

    // Anchor types: any public type from each assembly.
    private static readonly Assembly DomainAssembly = typeof(Shop.Domain.AssemblyMarker).Assembly;
    private static readonly Assembly ApplicationAssembly = typeof(Shop.Application.AssemblyMarker).Assembly;
    private static readonly Assembly ApiAssembly = typeof(Shop.Api.AssemblyMarker).Assembly;

    [Fact]
    public void Domain_does_not_depend_on_Infrastructure()
    {
        var result = Types.InAssembly(DomainAssembly)
            .That().ResideInNamespace(Domain)
            .ShouldNot().HaveDependencyOn(Infrastructure)
            .GetResult();

        Assert.True(result.IsSuccessful, Failing(result));
    }

    [Fact]
    public void Domain_does_not_depend_on_outer_layers_or_frameworks()
    {
        var result = Types.InAssembly(DomainAssembly)
            .ShouldNot().HaveDependencyOnAny(Application, Infrastructure, Api,
                "Microsoft.EntityFrameworkCore", "Microsoft.AspNetCore")
            .GetResult();

        Assert.True(result.IsSuccessful, Failing(result));
    }

    [Fact]
    public void Application_does_not_depend_on_Infrastructure_or_Api()
    {
        var result = Types.InAssembly(ApplicationAssembly)
            .ShouldNot().HaveDependencyOnAny(Infrastructure, Api)
            .GetResult();

        Assert.True(result.IsSuccessful, Failing(result));
    }

    [Fact]
    public void Controllers_do_not_use_DbContext()
    {
        var result = Types.InAssembly(ApiAssembly)
            .That().HaveNameEndingWith("Controller")
            .ShouldNot().HaveDependencyOnAny("Microsoft.EntityFrameworkCore", Infrastructure)
            .GetResult();

        Assert.True(result.IsSuccessful, Failing(result));
    }

    private static string Failing(TestResult result) =>
        "Failing types: " + string.Join(", ", result.FailingTypeNames ?? []);
}
