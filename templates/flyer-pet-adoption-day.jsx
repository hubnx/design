<Frame name="Pet adoption day" w={816} h={1056} flex="col" p={40} gap={24} bg="#FFDAD9">
  <Text name="Headline" w="fill" textAlign="center" size={76} lineHeight="115%" font="Poppins" weight={800} color="#431D49">Pet adoption day</Text>
  <Frame name="Meet the pets ⇄" w="fill" h="fill" flex="col" gap={20}>
    <Frame name="Portraits" w="fill" h="fill" flex="row" gap={18}>
      <Rectangle name="Dog photo?" w="fill" h="fill" roundedTL={180} roundedTR={180} roundedBL={32} roundedBR={32} fills={[linearGradient([['#F6956A', 0], ['#FFD492', 0.6], ['#FFF0C6', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      <Rectangle name="Cat photo?" w="fill" h="fill" roundedTL={180} roundedTR={180} roundedBL={32} roundedBR={32} fills={[linearGradient([['#9983D6', 0], ['#CCADE9', 0.6], ['#FFEBCB', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    </Frame>
    <Frame name="Visit" w="fill" h="hug" flex="col" justify="center" gap={22}>
      <Frame name="Greeting?" w="fill" h="hug" flex="row" items="center" justify="center" gap={20}>
        <Vector name="Paw" w={62} h={54} bg="#962956" d="M31 23C40 23 55 40 52 48C49 59 37 51 31 51C24 51 12 59 10 48C7 40 22 23 31 23Z M3 17C11 12 20 30 12 34C4 39 -5 21 3 17Z M20 0C29 -2 34 18 25 20C16 22 10 2 20 0Z M42 0C52 2 46 22 37 20C28 18 33 -2 42 0Z M59 17C67 21 58 39 50 34C42 30 51 12 59 17Z" />
        <Text name="Invitation" font="Caveat" weight={700} size={54} color="#962956">Come say hello!</Text>
      </Frame>
      <Frame name="Open doors" w="fill" h="hug" flex="col" gap={6}>
        <Text name="Schedule" w="fill" textAlign="center" font="Poppins" weight={700} size={34} color="#431D49">Saturday, May 8 · 11 am to 3 pm</Text>
        <Text name="Shelter" w="fill" textAlign="center" font="Poppins" weight={600} size={29} color="#431D49">Willow Street Animal Rescue</Text>
        <Text name="Address" w="fill" textAlign="center" font="Poppins" weight={500} size={25} color="#431D49">62 Willow Street, Tacoma</Text>
      </Frame>
      <Frame name="Adoptions" w="fill" h="hug" flex="col" py={18} px={22} gap={4} rounded={36} bg="#431D49">
        <Text name="Fee" w="fill" textAlign="center" font="Poppins" weight={700} size={30} color="#FFE0A1">$50 to adopt a dog or cat</Text>
        <Text name="Entry" w="fill" textAlign="center" font="Poppins" weight={500} size={23} color="#FFF5F4">Walk in with a photo ID and meet the animals.</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
